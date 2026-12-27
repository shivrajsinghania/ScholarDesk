import base64
import hashlib
import io
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import backend.config as cfg
from backend.db import normalize_q_key

GROQ_MODEL_LABELS = {m["id"]: m["label"] for m in cfg.VERIFIED_GROQ_MODELS}
_GROQ_MODELS_CACHE = {}  # key_hash -> {"ts": float, "models": list}
_GROQ_MODELS_LOCK = threading.Lock()
_NON_MCQ_MODEL_TOKENS = (
    "whisper", "orpheus", "guard", "safeguard", "tts", "stt",
    "playai", "moderation", "embed", "compound",
)


def fetch_live_groq_models(api_key, force_refresh=False):
    """Query Groq /openai/v1/models in real time and return capable chat models for this key."""
    if not api_key:
        return list(cfg.VERIFIED_GROQ_MODELS), "curated"

    key_hash = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
    now = time.time()
    if not force_refresh:
        with _GROQ_MODELS_LOCK:
            cached = _GROQ_MODELS_CACHE.get(key_hash)
            if cached and (now - cached["ts"] < 300):
                return list(cached["models"]), "live"

    try:
        req = urllib.request.Request(
            "https://api.groq.com/openai/v1/models",
            headers={
                "Authorization": f"Bearer {api_key}",
                "User-Agent": cfg.USER_AGENT,
                "Accept": "application/json",
            },
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=10, context=cfg.get_ssl_context()) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        raw_models = payload.get("data") or []
        live_ids = []
        for item in raw_models:
            mid = str(item.get("id", "")).strip()
            if not mid or item.get("active") is False:
                continue
            low = mid.lower()
            if any(tok in low for tok in _NON_MCQ_MODEL_TOKENS):
                continue
            live_ids.append(mid)

        priority = [m["id"] for m in cfg.VERIFIED_GROQ_MODELS]
        ordered = [mid for mid in priority if mid in live_ids] + sorted(
            [mid for mid in live_ids if mid not in priority]
        )
        if not ordered:
            return list(cfg.VERIFIED_GROQ_MODELS), "curated"

        result = [
            {
                "id": mid,
                "label": GROQ_MODEL_LABELS.get(mid, f"{mid} (Live Account Model)"),
            }
            for mid in ordered
        ]
        with _GROQ_MODELS_LOCK:
            _GROQ_MODELS_CACHE[key_hash] = {"ts": now, "models": result}
        return list(result), "live"
    except Exception:
        return list(cfg.VERIFIED_GROQ_MODELS), "curated"


def _strip_opt_prefix(text):
    return re.sub(r"^(?:option\s+)?[a-dA-D][\)\.\:\-]\s+", "", str(text or "").strip()).strip()


def _get_subject_curriculum_guidance(subject):
    s = (subject or "").lower()
    profiles = [
        (("excel", "spreadsheet"), "Cover cell referencing (relative/absolute/mixed), core formulas & functions (SUM, AVERAGE, IF, COUNTIF, VLOOKUP/XLOOKUP, INDEX-MATCH), formatting, data validation, conditional formatting, PivotTables, charts, and practical keyboard shortcuts."),
        (("word", "writer", "document"), "Cover document formatting, styles & templates, mail merge, headers/footers, page layout, tables, track changes, references/TOC, and productivity shortcuts."),
        (("powerpoint", "presentation", "impress"), "Cover slide layouts, master slides, transitions vs animations, multimedia embedding, presenter view, Slide Show shortcuts, and visual design principles."),
        (("computer fundamental", "fundamental", "basic computer", "dca", "adca", "ccc"), "Cover hardware vs software, CPU/ALU/CU, memory hierarchy (RAM, ROM, Cache, SSD/HDD), input/output devices, number systems (binary/decimal/hex), OS concepts, file systems, and computer generations/security."),
        (("internet", "network", "networking", "web"), "Cover protocols (HTTP/HTTPS, TCP/IP, DNS, SMTP, FTP), IP addressing, browsers, cybersecurity/phishing/SSL, cloud services, email etiquette, and network topologies/devices."),
        (("tally", "gst", "accounting", "accountancy", "commerce"), "Cover company creation, ledgers & groups, accounting/inventory vouchers (F4-F9), double-entry principles, GST ledgers & returns, trial balance, P&L, balance sheet, and Tally Prime shortcuts."),
        (("python",), "Cover data types, operators, strings/lists/tuples/dicts/sets, conditionals, loops, functions/scope/lambda, file I/O, exception handling, OOP basics, and short output-prediction questions."),
        (("html",), "Cover semantic HTML5 tags, forms & input validation, tables, lists, links/media attributes, meta tags, accessibility, and DOM structure."),
        (("css",), "Cover selectors & specificity, box model, Flexbox, CSS Grid, positioning, responsive media queries, units (rem/em/vh), and pseudo-classes/elements."),
        (("javascript", "js"), "Cover variables (let/const/var), types & coercion, functions/closures, arrays/objects, DOM manipulation, events, promises/async-await, and output-tracing snippets."),
        (("sql", "dbms", "database"), "Cover relational keys (PK, FK, candidate), normalization, DDL/DML/DCL commands, SELECT/WHERE/GROUP BY/HAVING/JOINs, aggregate functions, and ACID properties."),
        (("math", "algebra", "geometry", "calculus", "trigonometry"), "Cover conceptual theorems, multi-step numerical problem solving, formula application, and common trap misconceptions with realistic numeric distractors."),
        (("physics",), "Cover SI units & dimensions, conceptual laws, formula-based numericals, graphs/interpretations, and real-world applications."),
        (("chemistry",), "Cover atomic structure, periodic trends, chemical bonding, stoichiometry, reactions, acids/bases/salts, and organic/inorganic fundamentals."),
        (("biology", "science"), "Cover cellular structures, physiological processes, classification, genetics/ecology, diagrams/functions, and real-world scientific reasoning."),
        (("english", "grammar", "comprehension"), "Cover parts of speech, tenses, voice/narration, subject-verb agreement, prepositions, vocabulary/synonyms/antonyms, and error spotting."),
        (("history", "geography", "civics", "social", "sst"), "Cover factual accuracy, chronology, cause-and-effect, Indian constitution/civics, geography, and analytical reasoning."),
        (("gk", "general knowledge", "current"), "Cover high-yield Indian & world general knowledge, science facts, history/polity milestones, awards, and everyday awareness."),
        (("hindi", "vyakaran", "grammar"), "Cover Sandhi, Samas, Muhavare/Lokoktiyan, Vilom/Paryayvachi, Tatsam-Tadbhav, Ras/Alankar, sentence correction, and comprehension."),
        (("reasoning", "aptitude", "mental"), "Cover number/letter series, coding-decoding, analogy, blood relations, direction sense, syllogisms, and logical puzzles."),
    ]
    for keywords, guide in profiles:
        if any(k in s for k in keywords):
            return guide
    return f"Cover foundational definitions, core concepts, practical real-world applications, common misconceptions, and analytical problem-solving within '{subject}'."


_GENERIC_TRIGGER_RE = re.compile(
    r"^(?:go|do|generate|gen|create|make|start|run|ok|okay|yes|auto|mcq|mcqs|question|questions|"
    r"please|plz|pls|give|add|test|quiz|exam|banao|karo|bana\s*do|de\s*do|chalu\s*karo|shuru\s*karo)[!.\s]*$",
    re.IGNORECASE,
)


def _is_generic_trigger_prompt(raw_note):
    clean = (raw_note or "").strip()
    if not clean:
        return True
    if _GENERIC_TRIGGER_RE.match(clean):
        return True
    # 1-2 short filler words like "go ahead", "do it", "generate questions", "make mcq"
    tokens = re.findall(r"[a-zA-Z\u0900-\u097F]+", clean.lower())
    filler = {"go", "do", "it", "now", "ahead", "generate", "gen", "create", "make", "start", "run", "mcq", "mcqs", "question", "questions", "please", "plz", "some", "fast", "good", "best", "new"}
    return 0 < len(tokens) <= 3 and all(t in filler for t in tokens)


def build_professional_mcq_prompt(subject, count, difficulty, operator_prompt, exclude_questions=None, language="en"):
    raw_note = (operator_prompt or "").strip()
    low_note = raw_note.lower()
    is_auto_trigger = _is_generic_trigger_prompt(raw_note)
    wants_progression = any(
        w in low_note
        for w in ("beginner", "begginer", "basic", "advanced", "advance", "experienced", "exprenied", "all level", "zero to hero")
    )

    if wants_progression:
        diff_directive = (
            f"Design a balanced progressive curriculum mix centered around '{difficulty}' level: "
            "roughly 35% foundational/beginner, 40% intermediate/applied, and 25% advanced/scenario-based questions."
        )
    elif difficulty == "Easy":
        diff_directive = "Calibrate to Easy / Foundational level: clear core concepts, terminology, everyday usage, and direct identification."
    elif difficulty == "Hard":
        diff_directive = "Calibrate to Hard / Advanced level: scenario-based, multi-step reasoning, subtle distinctions, edge cases, and practical troubleshooting."
    else:
        diff_directive = "Calibrate to Medium / Intermediate level: conceptual understanding, practical application, and applied problem-solving."

    lang = (language or "en").strip().lower()
    if lang == "hi":
        lang_directive = (
            "LANGUAGE REQUIREMENT (NATURAL HINDI — DEVANAGARI): Write every question stem and all 4 options in clean, natural, "
            "grammatically accurate Hindi (Devanagari script) suited for Indian school/coaching exams. Avoid stiff/obscure Sanskritized words. "
            "Keep standard computer acronyms, keyboard shortcuts, code, formulas, and units (e.g. CPU, RAM, HTML, Ctrl+C, SI units) clear and accurate."
        )
    elif lang == "bilingual":
        lang_directive = (
            "LANGUAGE REQUIREMENT (BILINGUAL ENGLISH + HINDI): Write each question and option clearly in English followed by natural Hindi (Devanagari) in brackets, "
            "e.g. 'What is the shortcut to copy? (कॉपी करने का शॉर्टकट क्या है?)'."
        )
    else:
        lang_directive = "LANGUAGE REQUIREMENT: Write all questions and options in clear, simple, professional English."

    domain_guide = _get_subject_curriculum_guidance(subject)
    if is_auto_trigger:
        operator_section = (
            f"Autonomous Syllabus Mode (Operator triggered quick auto-generation for '{subject}' at '{difficulty}' level): "
            f"Intelligently choose {count} distinct, high-yield, exam-worthy topics spanning the breadth of '{subject}'—including conceptual, "
            "applied, and practical/numerical angles—so the set works immediately as a balanced, ready-to-use test paper."
        )
    else:
        operator_section = f'Operator Focus / Raw Notes (interpret intent cleanly even if brief, abbreviated, or misspelled): "{raw_note}"'

    exclude_section = ""
    if exclude_questions:
        sample = [q.strip().replace("\n", " ")[:140] for q in exclude_questions if q and q.strip()][:40]
        if sample:
            joined = "\n".join(f"- {q}" for q in sample)
            exclude_section = (
                "\n\nSTRICT ANTI-DUPLICATION LIST — Do NOT repeat, reword, or test the exact same fact as any of these existing questions:\n"
                f"{joined}"
            )

    system_prompt = (
        "You are a Senior Academic Assessment Designer and Curriculum Specialist for an educational examination portal. "
        "Your job is to transform any operator topic or raw instruction into exam-grade, unambiguous Multiple Choice Questions (MCQs).\n\n"
        "OUTPUT FORMAT (STRICT JSON ONLY):\n"
        'Return a JSON object with a single key "questions" containing an array of EXACTLY '
        f"{count} MCQ objects.\n"
        'Each object MUST have exact keys: "question", "option_a", "option_b", "option_c", "option_d", "correct_answer", "marks".\n'
        '"correct_answer" MUST be strictly one of: "Option A", "Option B", "Option C", "Option D".\n'
        '"marks" must be integer 1 (unless higher marks are explicitly specified).\n\n'
        "PEDAGOGICAL QUALITY RULES:\n"
        "1. Every question stem must be self-contained, grammatically crisp, and free of typos.\n"
        "2. All 4 options (A, B, C, D) must be plausible, distinct, and similar in tone/length. Never include 'A)' or '1.' prefixes inside option strings.\n"
        "3. Avoid lazy 'All of the above' / 'None of the above' options unless truly essential.\n"
        "4. Distribute correct answers evenly across Option A, Option B, Option C, and Option D.\n"
        "5. Every question in the array must test a different concept or angle—never produce duplicates or near-duplicates.\n"
        "6. RICH SYMBOLS, EQUATIONS & VISUALS (WHEN APPROPRIATE OR REQUESTED): Use proper notebook math/science notation cleanly—stacked fractions like \\\\frac{1}{3} or (1/3), roots like \\\\sqrt{x+1}, powers like x^{2}, chemical formulas like H2SO4 / CaCO3 -> CaO + CO2, and proper symbols (π, θ, α, β, Δ, Ω, °, ±, ×, ÷, ≤, ≥, ≠, ∑, ∫, ∠, △, →, ⇌). Whenever a question involves a pie chart, bar graph, or coordinate graph (or when the operator asks for graphs/pie charts/diagrams), embed our inline visual tag directly inside 'question': [pie: Label1=40, Label2=30, Label3=20, Label4=10], [bar: A=10, B=25, C=15, D=30], or [graph: y=x^2] / [graph: (0,0),(1,2),(2,4)]."
    )

    user_prompt = (
        f"Subject: {subject}\n"
        f"Required Question Count: EXACTLY {count}\n"
        f"Difficulty Calibration: {diff_directive}\n"
        f"{lang_directive}\n"
        f"Subject Syllabus Guidance: {domain_guide}\n"
        f"{operator_section}"
        f"{exclude_section}\n\n"
        f'Generate EXACTLY {count} unique, publication-ready MCQs now in the {{"questions": [...]}} JSON structure.'
    )
    return system_prompt, user_prompt


def _extract_json_objects_fallback(text_out):
    """Recover complete JSON MCQ objects if a model response was truncated or had minor noise."""
    decoder = json.JSONDecoder()
    items = []
    idx = 0
    n = len(text_out)
    while idx < n:
        pos = text_out.find("{", idx)
        if pos == -1:
            break
        try:
            obj, end_idx = decoder.raw_decode(text_out, pos)
            if isinstance(obj, dict) and "question" in obj and ("option_a" in obj or "options" in obj):
                items.append(obj)
            idx = end_idx
        except json.JSONDecodeError:
            idx = pos + 1
    return items


def _parse_and_clean_mcqs(text_out, subject):
    text_out = (text_out or "").strip()
    if not text_out:
        return []

    if "```" in text_out:
        fenced = re.findall(r"```(?:json)?\s*([\s\S]*?)```", text_out, flags=re.IGNORECASE)
        if fenced:
            text_out = max(fenced, key=len).strip()

    parsed = None
    try:
        parsed = json.loads(text_out)
    except json.JSONDecodeError:
        first_brace = min([i for i in (text_out.find("{"), text_out.find("[")) if i != -1], default=-1)
        if first_brace != -1:
            candidate = text_out[first_brace:]
            last_brace = max(candidate.rfind("}"), candidate.rfind("]"))
            if last_brace != -1:
                try:
                    parsed = json.loads(candidate[: last_brace + 1])
                except json.JSONDecodeError:
                    parsed = None

    if isinstance(parsed, dict):
        items = parsed.get("questions") or parsed.get("items") or parsed.get("mcqs") or []
    elif isinstance(parsed, list):
        items = parsed
    else:
        items = _extract_json_objects_fallback(text_out)

    cleaned = []
    for item in items:
        if not isinstance(item, dict):
            continue
        q_text = str(item.get("question", "")).strip()
        if not q_text:
            continue

        if isinstance(item.get("options"), list) and len(item["options"]) >= 4:
            opts_raw = item["options"][:4]
        else:
            opts_raw = [
                item.get("option_a", ""),
                item.get("option_b", ""),
                item.get("option_c", ""),
                item.get("option_d", ""),
            ]
        oa, ob, oc, od = [_strip_opt_prefix(o) for o in opts_raw]
        if not all([oa, ob, oc, od]):
            continue
        if len({oa.lower(), ob.lower(), oc.lower(), od.lower()}) < 4:
            continue

        raw_ans = str(item.get("correct_answer") or "").strip()
        if not raw_ans:
            continue
        ans_upper = raw_ans.upper()
        ans = None
        if ans_upper in ("A", "B", "C", "D"):
            ans = f"Option {ans_upper}"
        elif ans_upper in ("OPTION A", "OPTION B", "OPTION C", "OPTION D"):
            ans = f"Option {ans_upper[-1]}"
        else:
            m = re.match(r"^(?:OPTION\s+)?([A-D])(?:[\)\.\:\s]|$)", ans_upper)
            if m:
                ans = f"Option {m.group(1)}"
            else:
                ans_norm = _strip_opt_prefix(raw_ans).lower()
                opt_map = {oa.lower(): "Option A", ob.lower(): "Option B", oc.lower(): "Option C", od.lower(): "Option D"}
                ans = opt_map.get(ans_norm)
        if not ans:
            continue

        try:
            mks = max(1, int(item.get("marks") or 1))
        except (TypeError, ValueError):
            mks = 1

        cleaned.append({
            "subject": subject,
            "question": q_text,
            "option_a": oa,
            "option_b": ob,
            "option_c": oc,
            "option_d": od,
            "correct_answer": ans,
            "marks": mks,
        })
    return cleaned


def _call_gemini_once(api_key, subject, count, difficulty, prompt_text, file_b64=None, file_mime=None, exclude_questions=None, language="en", auto_count=False):
    system_instruction, user_prompt = build_professional_mcq_prompt(
        subject, count, difficulty, prompt_text, exclude_questions=exclude_questions, language=language
    )

    parts = []
    if file_b64 and file_mime:
        extract_rule = (
            "If an item in the file is a Q&A note, definition, or statement without A/B/C/D options, "
            "create 1 accurate option from the note's answer and 3 plausible, distinct distractors. "
            "Fix any OCR/handwriting typos and format every question and option cleanly."
        )
        exclude_note = ""
        if exclude_questions:
            sample_ex = "\n".join(f"- {q}" for q in exclude_questions[-35:])
            exclude_note = f"\n\nALREADY EXTRACTED (DO NOT REPEAT THESE):\n{sample_ex}"

        if auto_count:
            file_directive = (
                f"Extract EVERY SINGLE question, numbered item, or Q&A concept from this material for subject '{subject}' "
                f"({difficulty} level). Do NOT stop early — extract ALL remaining unextracted items in clean MCQ JSON. "
                f"{extract_rule} Additional instructions: {prompt_text or 'None'}.{exclude_note}"
            )
        else:
            file_directive = (
                f"Extract up to {count} MCQs (or create {count} {difficulty}-level MCQs from the material) for subject '{subject}'. "
                f"{extract_rule} Additional instructions: {prompt_text or 'None'}.{exclude_note}"
            )

        if file_mime.startswith("text/") or file_mime == "application/csv":
            decoded_txt = base64.b64decode(file_b64).decode("utf-8", errors="replace")
            parts.append({"text": f"{file_directive}\n\n{decoded_txt[:45000]}"})
        else:
            parts.append({"inline_data": {"mime_type": file_mime, "data": file_b64}})
            parts.append({"text": file_directive})
    else:
        parts.append({"text": user_prompt})

    gen_cfg = {
        "temperature": 0.45,
        "maxOutputTokens": 8192,
        "responseMimeType": "application/json",
        "thinkingConfig": {"thinkingBudget": 0},
    }
    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"parts": parts}],
        "generationConfig": gen_cfg,
    }

    http_timeout = 25 if cfg.IS_CLOUD_ENV else 90

    def _do_post(model_id, pl):
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={urllib.parse.quote(api_key)}"
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(pl).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": cfg.USER_AGENT},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=http_timeout, context=cfg.get_ssl_context()) as resp:
            return json.loads(resp.read().decode("utf-8"))

    body = None
    last_err = None
    for gem_model in ("gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-3.5-flash-lite"):
        try:
            body = _do_post(gem_model, payload)
            break
        except urllib.error.HTTPError as he:
            last_err = he
            if he.code == 400:
                err_bytes = he.read()
                err_txt = err_bytes.decode("utf-8", errors="ignore")
                if "thinking" in err_txt.lower():
                    clean_pl = dict(payload)
                    clean_pl["generationConfig"] = {k: v for k, v in gen_cfg.items() if k != "thinkingConfig"}
                    body = _do_post(gem_model, clean_pl)
                    break
                raise urllib.error.HTTPError(he.url, he.code, he.msg, he.headers, io.BytesIO(err_bytes))
            if he.code in (404, 429, 503):
                continue
            raise
    if body is None and last_err is not None:
        raise last_err

    cand = (body.get("candidates") or [{}])[0]
    part_texts = [p.get("text", "") for p in (cand.get("content") or {}).get("parts", []) if p.get("text")]
    return _parse_and_clean_mcqs("\n".join(part_texts), subject)


def _call_groq_once(api_key, subject, count, difficulty, prompt_text, file_b64=None, file_mime=None, model="qwen/qwen3.8-27b", exclude_questions=None, language="en"):
    url = "https://api.groq.com/openai/v1/chat/completions"
    system_prompt, user_msg = build_professional_mcq_prompt(
        subject, count, difficulty, prompt_text, exclude_questions=exclude_questions, language=language
    )

    if file_b64 and file_mime:
        if file_mime.startswith("text/") or file_mime == "application/csv":
            decoded_txt = base64.b64decode(file_b64).decode("utf-8", errors="replace")
            user_msg = (
                f"Extract or create up to {count} {difficulty}-level MCQs for subject '{subject}' from this text.\n"
                f"Additional instructions: {prompt_text or 'None'}\n\n{decoded_txt[:28000]}"
            )
        else:
            raise ValueError("Groq only supports text/prompt generation. Use Gemini for Image or PDF extraction.")

    chosen_model = (model or "qwen/qwen3.8-27b").strip()
    low_m = chosen_model.lower()

    payload = {
        "model": chosen_model,
        "temperature": 0.45,
        "max_completion_tokens": 6144,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_msg},
        ],
    }
    if "gpt-oss" in low_m:
        payload["reasoning_effort"] = "low"
        payload["include_reasoning"] = False
    elif "qwen" in low_m:
        payload["reasoning_effort"] = "none"

    def _do_post(pl):
        req = urllib.request.Request(
            url,
            data=json.dumps(pl).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "User-Agent": cfg.USER_AGENT,
                "Accept": "application/json",
            },
            method="POST",
        )
        http_timeout = 25 if cfg.IS_CLOUD_ENV else 75
        with urllib.request.urlopen(req, timeout=http_timeout, context=cfg.get_ssl_context()) as resp:
            return json.loads(resp.read().decode("utf-8"))

    try:
        body = _do_post(payload)
    except urllib.error.HTTPError as he:
        err_bytes = he.read()
        err_txt = err_bytes.decode("utf-8", errors="ignore")
        if he.code == 400 and (
            "reasoning_effort" in err_txt
            or "include_reasoning" in err_txt
            or "json_validate_failed" in err_txt
            or "Failed to generate JSON" in err_txt
        ):
            clean_pl = dict(payload)
            if "reasoning_effort" in err_txt or "include_reasoning" in err_txt:
                clean_pl.pop("reasoning_effort", None)
                clean_pl.pop("include_reasoning", None)
            if "json_validate_failed" in err_txt or "Failed to generate JSON" in err_txt:
                clean_pl.pop("response_format", None)
            body = _do_post(clean_pl)
        else:
            raise urllib.error.HTTPError(he.url, he.code, he.msg, he.headers, io.BytesIO(err_bytes))

    content = ((body.get("choices") or [{}])[0].get("message") or {}).get("content", "")
    return _parse_and_clean_mcqs(content, subject)


def generate_mcqs_reliable(
    *,
    provider,
    groq_model,
    gem_key,
    groq_key,
    subject,
    count,
    difficulty,
    prompt_text,
    file_b64=None,
    file_mime=None,
    existing_questions=None,
    language="en",
    auto_count=False,
):
    """Generate exact-count, deduplicated MCQs using 15-per-call batching and smart model failover."""
    is_binary_file = bool(file_b64 and file_mime and not (file_mime.startswith("text/") or file_mime == "application/csv"))
    is_text_file = bool(file_b64 and file_mime and not is_binary_file)
    has_file = bool(file_b64 and file_mime)

    seen_keys = set()
    exclude_list = []
    for q in (existing_questions or []):
        k = normalize_q_key(q)
        if k and k not in seen_keys:
            seen_keys.add(k)
            exclude_list.append(q)

    collected = []
    used_providers = []

    def _add_unique(batch):
        added = 0
        for item in batch:
            k = normalize_q_key(item.get("question"))
            if k and k not in seen_keys:
                seen_keys.add(k)
                exclude_list.append(item["question"])
                collected.append(item)
                added += 1
        return added

    if provider == "gemini" or is_binary_file or (auto_count and has_file and gem_key):
        if not gem_key:
            raise ValueError("Gemini API Key is required for Image/PDF extraction or Gemini generation.")
        if auto_count and has_file:
            batch = _call_gemini_once(
                gem_key, subject, 40, difficulty, prompt_text,
                file_b64=file_b64, file_mime=file_mime, exclude_questions=exclude_list,
                language=language, auto_count=True,
            )
            _add_unique(batch)
            return collected, "Gemini Flash-Lite"

        rounds = 1 if is_binary_file else (2 if cfg.IS_CLOUD_ENV else 3)
        for _ in range(rounds):
            remaining = count - len(collected)
            if remaining <= 0:
                break
            batch_target = min(15, remaining) if not is_binary_file else count
            batch = _call_gemini_once(
                gem_key, subject, batch_target, difficulty, prompt_text,
                file_b64=file_b64, file_mime=file_mime, exclude_questions=exclude_list,
                language=language, auto_count=False,
            )
            _add_unique(batch)
            if "Gemini 3.5 Flash-Lite" not in used_providers:
                used_providers.append("Gemini 3.5 Flash-Lite")
            if is_binary_file or not batch:
                break
        return collected[:count], " + ".join(used_providers) or "Gemini 3.5 Flash-Lite"

    if not groq_key:
        raise ValueError("Groq API Key is not configured in Exam Settings.")

    live_models, _ = fetch_live_groq_models(groq_key)
    live_ids = [m["id"] for m in live_models]
    candidate_models = []
    if groq_model and groq_model in live_ids:
        candidate_models.append(groq_model)
    for mid in live_ids:
        if mid not in candidate_models:
            candidate_models.append(mid)
    if not candidate_models:
        candidate_models = [m["id"] for m in cfg.VERIFIED_GROQ_MODELS]

    last_err = None
    max_rounds = 2 if (is_text_file or cfg.IS_CLOUD_ENV) else 6
    model_idx = 0

    for _round in range(max_rounds):
        remaining = count - len(collected)
        if remaining <= 0:
            break
        batch_target = min(15, remaining) if not is_text_file else remaining

        round_succeeded = False
        while model_idx < len(candidate_models):
            curr_model = candidate_models[model_idx]
            try:
                batch = _call_groq_once(
                    groq_key,
                    subject,
                    batch_target,
                    difficulty,
                    prompt_text,
                    file_b64=file_b64 if _round == 0 else None,
                    file_mime=file_mime if _round == 0 else None,
                    model=curr_model,
                    exclude_questions=exclude_list,
                    language=language,
                )
                _add_unique(batch)
                label = f"Groq ({curr_model})"
                if label not in used_providers:
                    used_providers.append(label)
                round_succeeded = True
                if len(batch) == 0:
                    model_idx += 1
                break
            except urllib.error.HTTPError as he:
                last_err = he
                if he.code in (400, 404, 429, 500, 502, 503, 504):
                    model_idx += 1
                    if he.code == 429:
                        time.sleep(1.0)
                    continue
                raise
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as net_err:
                last_err = net_err
                model_idx += 1
                continue

        if not round_succeeded:
            break

    if len(collected) < count and provider == "auto" and gem_key and not is_text_file:
        for _ in range(1 if cfg.IS_CLOUD_ENV else 2):
            remaining = count - len(collected)
            if remaining <= 0:
                break
            try:
                batch = _call_gemini_once(
                    gem_key, subject, min(15, remaining), difficulty, prompt_text,
                    exclude_questions=exclude_list, language=language,
                )
                if _add_unique(batch) == 0:
                    break
                if "Gemini 3.5 Flash-Lite" not in used_providers:
                    used_providers.append("Gemini 3.5 Flash-Lite")
            except Exception as gem_err:
                if last_err is None:
                    last_err = gem_err
                break

    if not collected and last_err is not None:
        raise last_err

    return collected[:count], " + ".join(used_providers) or f"Groq ({candidate_models[0]})"
