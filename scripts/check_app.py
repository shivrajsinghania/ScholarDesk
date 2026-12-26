"""Zero-dependency integrity check for Digital Tech MCQ.

Run after any HTML, JS, Service Worker, or Python change:
    python scripts/check_app.py
"""

from __future__ import annotations

import glob
import os
import py_compile
import re
import sys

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
    for path in sorted(targets):
        if not os.path.exists(path):
            continue
        try:
            py_compile.compile(path, doraise=True)
        except py_compile.PyCompileError as exc:
            errors.append(f"Python syntax error in {os.path.relpath(path, ROOT)}: {exc}")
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
        # Skip guarded single-line patterns like `if ($("foo")) $("foo").bar`
        # or `$("foo")?.bar`
        stripped = line.strip()
        if stripped.startswith("//"):
            continue
        for match in re.finditer(r'\$\("([^"]+)"\)\.(?!\?)', line):
            eid = match.group(1)
            if eid in known_ids:
                continue
            if re.search(rf'if\s*\(\s*\$\("{re.escape(eid)}"\)\s*\)', line):
                continue
            # Also allow `if ($("foo")) {` on the previous 1-4 lines
            context = "".join(lines[max(0, line_no - 5) : line_no - 1])
            if re.search(rf'if\s*\(\s*\$\("{re.escape(eid)}"\)\s*\)', context):
                continue
            errors.append(
                f"Unguarded missing DOM ID #{eid} in web/app.js:{line_no} -> {stripped[:100]}"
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
        ("DOM ID references (web/app.js)", check_dom_ids),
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
