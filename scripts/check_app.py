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

# Intentionally excluded from PWA precache (sw.js bypasses dev-panel)
SW_EXCLUDED_JS = {"dev-panel.js"}


def _all_frontend_js() -> list[str]:
    return [APP_JS] + sorted(glob.glob(os.path.join(WEB_DIR, "js", "*.js")))


def _all_frontend_css() -> list[str]:
    return [os.path.join(WEB_DIR, "styles.css")] + sorted(
        glob.glob(os.path.join(WEB_DIR, "css", "*.css"))
    )


def check_python_syntax() -> list[str]:
    errors: list[str] = []
    targets = [os.path.join(ROOT, "server.py")]
    targets.extend(glob.glob(os.path.join(ROOT, "api", "*.py")))
    targets.extend(glob.glob(os.path.join(ROOT, "backend", "**", "*.py"), recursive=True))
    targets.extend(glob.glob(os.path.join(ROOT, "scripts", "*.py")))
    targets.extend(glob.glob(os.path.join(ROOT, "tests", "*.py")))
    for path in sorted(set(targets)):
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
            errors.append(f'Duplicate HTML id="{eid}" appears {cnt} times in web/index.html')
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

    js_files = _all_frontend_js()
    for jf in js_files:
        with open(jf, "r", encoding="utf-8") as f:
            txt = f.read()
        known_ids.update(re.findall(r'id="([^"${]+)"', txt))
        known_ids.update(re.findall(r"id='([^'${]+)'", txt))

    for jf in js_files:
        rel = os.path.relpath(jf, ROOT)
        with open(jf, "r", encoding="utf-8") as f:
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
                    f"Unguarded missing DOM ID #{eid} in {rel}:{line_no} -> {stripped[:100]}"
                )
    return errors


def check_circular_es_imports() -> list[str]:
    errors: list[str] = []
    js_files = _all_frontend_js()
    graph: dict[str, list[str]] = {}

    for jf in js_files:
        norm_src = os.path.normpath(jf)
        graph[norm_src] = []
        with open(jf, "r", encoding="utf-8") as f:
            txt = f.read()
        for spec in re.findall(r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]""", txt):
            if not spec.startswith("."):
                continue
            clean = spec.split("?", 1)[0]
            target = os.path.normpath(os.path.join(os.path.dirname(jf), clean))
            if not os.path.exists(target):
                errors.append(
                    f"Broken ES import '{spec}' in {os.path.relpath(jf, ROOT)}"
                )
            else:
                graph[norm_src].append(target)

    # DFS cycle detection
    state_map: dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=done
    path_stack: list[str] = []

    def dfs(node: str) -> None:
        state_map[node] = 1
        path_stack.append(node)
        for nxt in graph.get(node, []):
            st = state_map.get(nxt, 0)
            if st == 1:
                cycle_start = path_stack.index(nxt)
                cycle = [os.path.relpath(p, ROOT) for p in path_stack[cycle_start:] + [nxt]]
                errors.append("Circular ES module import: " + " -> ".join(cycle))
            elif st == 0:
                dfs(nxt)
        path_stack.pop()
        state_map[node] = 2

    for node in sorted(graph):
        if state_map.get(node, 0) == 0:
            dfs(node)

    return errors


def check_svg_id_stripping() -> list[str]:
    errors: list[str] = []
    for jf in _all_frontend_js():
        rel = os.path.relpath(jf, ROOT)
        with open(jf, "r", encoding="utf-8") as f:
            lines = f.readlines()
        for line_no, line in enumerate(lines, start=1):
            if 'removeAttribute("id")' in line and 'closest("svg")' not in line:
                window = "".join(lines[max(0, line_no - 3) : line_no])
                if 'closest("svg")' not in window:
                    errors.append(
                        f'Unsafe removeAttribute("id") in {rel}:{line_no} '
                        "(can strip SVG gradient IDs; use clonePreservingSvgIds)"
                    )
    return errors


def check_print_css_single_source() -> list[str]:
    errors: list[str] = []
    hits: list[str] = []
    for path in _all_frontend_css():
        rel = os.path.relpath(path, ROOT)
        with open(path, "r", encoding="utf-8") as f:
            content = f.read()
        if re.search(r"\.cert-print-page\b[^{]*\{", content):
            hits.append(rel)
        if os.path.basename(path).startswith("cert-template-") and "@media print" in content:
            errors.append(
                f"Template CSS {rel} contains @media print (move print rules to web/css/print.css)"
            )
    if hits != [os.path.join("web", "css", "print.css")]:
        errors.append(
            "Expected '.cert-print-page' print rules in ONLY web/css/print.css, "
            f"found in {len(hits)}: {', '.join(hits)}"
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
    asset_set = set(assets)
    for asset in assets:
        if asset == "/":
            continue
        full = os.path.join(WEB_DIR, asset.lstrip("/"))
        if not os.path.exists(full):
            errors.append(f"Missing CORE_ASSETS file referenced in web/sw.js: {asset}")

    # Verify every web/js/*.js (except excluded) and web/css/*.css is listed in CORE_ASSETS
    for jf in sorted(glob.glob(os.path.join(WEB_DIR, "js", "*.js"))):
        bn = os.path.basename(jf)
        if bn in SW_EXCLUDED_JS:
            continue
        expected = f"/js/{bn}"
        if expected not in asset_set:
            errors.append(f"Frontend JS module missing from web/sw.js CORE_ASSETS: {expected}")

    for cf in sorted(glob.glob(os.path.join(WEB_DIR, "css", "*.css"))):
        bn = os.path.basename(cf)
        expected = f"/css/{bn}"
        if expected not in asset_set:
            errors.append(f"Frontend CSS module missing from web/sw.js CORE_ASSETS: {expected}")

    return errors


def main() -> int:
    all_errors: list[str] = []
    checks = [
        ("Python syntax (server, api, backend/**, scripts, tests)", check_python_syntax),
        ("Duplicate HTML IDs", check_duplicate_html_ids),
        ("HTML local asset references", check_html_asset_refs),
        ("DOM ID references (web/app.js + web/js/*.js)", check_dom_ids),
        ("ES module imports & circular dependency check", check_circular_es_imports),
        ("SVG gradient ID preservation (all JS modules)", check_svg_id_stripping),
        ("Certificate print CSS single source (web/css/print.css)", check_print_css_single_source),
        ("Service Worker CORE_ASSETS completeness", check_sw_assets),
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
