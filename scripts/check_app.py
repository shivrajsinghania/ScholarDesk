"""Zero-dependency static integrity check for Digital Tech MCQ.

Run after any HTML, CSS, JS, Service Worker, or Python change:
    python scripts/check_app.py
"""

from __future__ import annotations

import collections
import glob
import os
import py_compile
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_DIR = os.path.join(ROOT, "web")
INDEX_HTML = os.path.join(WEB_DIR, "index.html")
APP_JS = os.path.join(WEB_DIR, "app.js")
SW_JS = os.path.join(WEB_DIR, "sw.js")


def check_python_syntax() -> list[str]:
    errors: list[str] = []
    targets = [os.path.join(ROOT, "server.py")]
    targets.extend(glob.glob(os.path.join(ROOT, "api", "*.py")))
    targets.extend(glob.glob(os.path.join(ROOT, "backend", "*.py")))
    targets.extend(glob.glob(os.path.join(ROOT, "tests", "*.py")))
    for path in sorted(targets):
        if not os.path.exists(path):
            continue
        try:
            py_compile.compile(path, doraise=True)
        except py_compile.PyCompileError as exc:
            errors.append(f"Python syntax error in {os.path.relpath(path, ROOT)}: {exc}")
    return errors


def check_duplicate_html_ids() -> list[str]:
    errors: list[str] = []
    with open(INDEX_HTML, "r", encoding="utf-8") as f:
        html = f.read()
    # Ignore inline SVG <defs> IDs by scanning only outside <svg>...</svg>
    stripped = re.sub(r"<svg\b[^>]*>.*?</svg>", "", html, flags=re.S | re.I)
    counts = collections.Counter(re.findall(r'\bid="([^"]+)"', stripped))
    for eid, cnt in sorted(counts.items()):
        if cnt > 1:
            errors.append(f"Duplicate HTML id=\"{eid}\" appears {cnt} times in web/index.html")
    return errors


def check_html_asset_refs() -> list[str]:
    errors: list[str] = []
    with open(INDEX_HTML, "r", encoding="utf-8") as f:
        html = f.read()
    patterns = [
        r'<link[^>]+href="([^"]+)"',
        r'<script[^>]+src="([^"]+)"',
    ]
    for pat in patterns:
        for ref in re.findall(pat, html, flags=re.I):
            if ref.startswith(("http://", "https://", "data:", "#")):
                continue
            clean = ref.split("?", 1)[0].lstrip("/")
            if not clean:
                continue
            full = os.path.join(WEB_DIR, clean)
            if not os.path.exists(full):
                errors.append(f"Missing local asset referenced in web/index.html: {ref}")
    return errors


def check_dom_ids() -> list[str]:
    errors: list[str] = []
    with open(INDEX_HTML, "r", encoding="utf-8") as f:
        html = f.read()
    known_ids = set(re.findall(r'id="([^"]+)"', html))

    js_files = [APP_JS] + sorted(glob.glob(os.path.join(WEB_DIR, "js", "*.js")))
    for jf in js_files:
        with open(jf, "r", encoding="utf-8") as f:
            txt = f.read()
        known_ids.update(re.findall(r'id="([^"${]+)"', txt))
        known_ids.update(re.findall(r"id='([^'${]+)'", txt))

    with open(APP_JS, "r", encoding="utf-8") as f:
        lines = f.readlines()

    for line_no, line in enumerate(lines, start=1):
        stripped = line.strip()
        if stripped.startswith("//"):
            continue
        for match in re.finditer(r'\$\("([^"]+)"\)\.(?!\?)', line):
            eid = match.group(1)
            if eid in known_ids:
                continue
            if re.search(rf'if\s*\(\s*\$\("{re.escape(eid)}"\)\s*\)', line):
                continue
            context = "".join(lines[max(0, line_no - 5) : line_no - 1])
            if re.search(rf'if\s*\(\s*\$\("{re.escape(eid)}"\)\s*\)', context):
                continue
            errors.append(
                f"Unguarded missing DOM ID #{eid} in web/app.js:{line_no} -> {stripped[:100]}"
            )
    return errors


def check_svg_id_stripping() -> list[str]:
    errors: list[str] = []
    with open(APP_JS, "r", encoding="utf-8") as f:
        lines = f.readlines()
    for line_no, line in enumerate(lines, start=1):
        if 'removeAttribute("id")' in line and "closest(\"svg\")" not in line:
            window = "".join(lines[max(0, line_no - 3) : line_no])
            if 'closest("svg")' not in window:
                errors.append(
                    f"Unsafe removeAttribute(\"id\") in web/app.js:{line_no} (can strip SVG gradient IDs; use clonePreservingSvgIds)"
                )
    return errors


def check_print_css_single_source() -> list[str]:
    errors: list[str] = []
    css_files = [os.path.join(WEB_DIR, "styles.css")] + sorted(
        glob.glob(os.path.join(WEB_DIR, "css", "*.css"))
    )
    hits: list[str] = []
    for path in css_files:
        with open(path, "r", encoding="utf-8") as f:
            content = f.read()
        if re.search(r"#print-sandbox\.print-mode-cert\s+\.cert-print-page\s*\{", content):
            hits.append(os.path.relpath(path, ROOT))
    if len(hits) > 1:
        errors.append(
            "Duplicate '#print-sandbox.print-mode-cert .cert-print-page' rule in multiple CSS files "
            f"(keep styles.css as single source of truth): {', '.join(hits)}"
        )
    return errors


def check_sw_assets() -> list[str]:
    errors: list[str] = []
    with open(SW_JS, "r", encoding="utf-8") as f:
        sw = f.read()
    block = re.search(r"CORE_ASSETS\s*=\s*\[(.*?)\];", sw, flags=re.S)
    if not block:
        return ["Could not locate CORE_ASSETS array in web/sw.js"]
    assets = re.findall(r'"(/[^"]+)"', block.group(1))
    for asset in assets:
        if asset == "/":
            continue
        full = os.path.join(WEB_DIR, asset.lstrip("/"))
        if not os.path.exists(full):
            errors.append(f"Missing CORE_ASSETS file referenced in web/sw.js: {asset}")
    return errors


def main() -> int:
    all_errors: list[str] = []
    checks = [
        ("Python syntax", check_python_syntax),
        ("Duplicate HTML IDs", check_duplicate_html_ids),
        ("HTML local asset references", check_html_asset_refs),
        ("DOM ID references (web/app.js)", check_dom_ids),
        ("SVG gradient ID preservation", check_svg_id_stripping),
        ("Certificate print CSS single source", check_print_css_single_source),
        ("Service Worker CORE_ASSETS", check_sw_assets),
    ]
    for label, fn in checks:
        errs = fn()
        if errs:
            print(f"[FAIL] {label}")
            for err in errs:
                print(f"       - {err}")
            all_errors.extend(errs)
        else:
            print(f"[OK]   {label}")

    if all_errors:
        print(f"\nFound {len(all_errors)} issue(s).")
        return 1
    print("\nAll checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
