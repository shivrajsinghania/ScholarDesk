import { escapeHtml } from "./utils.js";

/**
 * 100% offline, deterministic, XSS-safe Math, Science, Notebook-Fraction & Inline Graph renderer.
 * Preserves IT/HTML/code snippets (<div>, HTML5, CSS3, IPv4, snake_case, dates) untouched
 * while rendering notebook fractions, roots, powers, subscripts, LaTeX equations,
 * chemical formulas, and inline SVG [pie:...], [bar:...], [graph:...] diagrams.
 */

const LATEX_SYMBOLS = {
  "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\Delta": "Δ",
  "\\epsilon": "ε", "\\varepsilon": "ε", "\\zeta": "ζ", "\\eta": "η",
  "\\theta": "θ", "\\Theta": "Θ", "\\lambda": "λ", "\\Lambda": "Λ",
  "\\mu": "μ", "\\nu": "ν", "\\pi": "π", "\\Pi": "Π", "\\rho": "ρ",
  "\\sigma": "σ", "\\Sigma": "Σ", "\\tau": "τ", "\\phi": "φ", "\\Phi": "Φ",
  "\\psi": "ψ", "\\omega": "ω", "\\Omega": "Ω",
  "\\times": "×", "\\cdot": "·", "\\div": "÷", "\\pm": "±", "\\mp": "∓",
  "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠",
  "\\approx": "≈", "\\equiv": "≡", "\\propto": "∝", "\\infty": "∞",
  "\\degree": "°", "\\circ": "°", "\\angle": "∠", "\\triangle": "△",
  "\\perp": "⊥", "\\parallel": "∥", "\\therefore": "∴", "\\because": "∵",
  "\\in": "∈", "\\notin": "∉", "\\subset": "⊂", "\\subseteq": "⊆",
  "\\cup": "∪", "\\cap": "∩", "\\emptyset": "∅",
  "\\rightarrow": "→", "\\to": "→", "\\leftarrow": "←", "\\leftrightarrow": "↔",
  "\\Rightarrow": "⇒", "\\Leftarrow": "⇐", "\\Leftrightarrow": "⇔",
  "\\rightleftharpoons": "⇌", "\\uparrow": "↑", "\\downarrow": "↓",
  "\\sum": "∑", "\\prod": "∏", "\\int": "∫", "\\partial": "∂", "\\nabla": "∇",
  "\\sin": "sin", "\\cos": "cos", "\\tan": "tan", "\\cot": "cot",
  "\\sec": "sec", "\\csc": "csc", "\\log": "log", "\\ln": "ln", "\\lim": "lim",
};

const KNOWN_CHEM_FORMULAS = new Set([
  "H2O", "H2O2", "CO2", "SO2", "SO3", "NO2", "N2O", "N2O5", "O2", "O3", "N2", "H2", "Cl2", "Br2", "I2", "F2",
  "NH3", "NH4", "NH4Cl", "NH4OH", "CH4", "C2H6", "C2H4", "C2H2", "C3H8", "C4H10", "C6H6",
  "C2H5OH", "CH3OH", "CH3COOH", "HCOOH", "C6H12O6", "C12H22O11",
  "H2SO4", "H2SO3", "HNO3", "H2CO3", "H3PO4", "H2S",
  "Na2CO3", "NaHCO3", "Na2SO4", "Na2O", "Na2S", "K2CO3", "K2SO4", "K2Cr2O7", "KMnO4", "KClO3",
  "CaCO3", "CaCl2", "CaSO4", "Ca(OH)2", "Ca(NO3)2", "Ca3(PO4)2",
  "MgCl2", "MgSO4", "Mg(OH)2", "MgCO3", "Mg3N2",
  "Al2O3", "AlCl3", "Al2(SO4)3", "Al(OH)3",
  "Fe2O3", "Fe3O4", "FeSO4", "FeCl2", "FeCl3", "Fe(OH)3",
  "CuSO4", "CuO", "Cu2O", "CuCl2", "CuCO3",
  "ZnSO4", "ZnCl2", "ZnCO3", "AgNO3", "Ag2S", "Ag2O",
  "BaCl2", "BaSO4", "Pb(NO3)2", "PbI2", "PbO2", "SiO2", "MnO2", "P4O10", "P2O5", "P4", "S8",
]);

const CHART_COLORS = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"];

function makeFracHtml(num, den) {
  return `<span class="math-frac"><span class="math-num">${num}</span><span class="math-den">${den}</span></span>`;
}

function renderPieSvg(spec) {
  const entries = spec.split(",").map((part) => {
    const idx = part.lastIndexOf("=");
    if (idx === -1) return null;
    const label = part.slice(0, idx).trim();
    const val = parseFloat(part.slice(idx + 1).trim());
    if (!label || !Number.isFinite(val) || val <= 0) return null;
    return { label, val };
  }).filter(Boolean).slice(0, 8);
  if (!entries.length) return "";

  const total = entries.reduce((s, e) => s + e.val, 0);
  let angle = -Math.PI / 2;
  const cx = 64, cy = 64, r = 52;
  const slices = entries.map((e, i) => {
    const frac = e.val / total;
    const sweep = frac * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    angle += sweep;
    const x2 = cx + r * Math.cos(angle);
    const y2 = cy + r * Math.sin(angle);
    const largeArc = sweep > Math.PI ? 1 : 0;
    const color = CHART_COLORS[i % CHART_COLORS.length];
    if (entries.length === 1) {
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`;
    }
    return `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color}" stroke="#fff" stroke-width="1.5" />`;
  }).join("");

  const legend = entries.map((e, i) => {
    const pct = Math.round((e.val / total) * 100);
    const color = CHART_COLORS[i % CHART_COLORS.length];
    return `<span class="q-chart-leg-item"><i style="background:${color}"></i>${escapeHtml(e.label)}: <strong>${e.val}</strong> (${pct}%)</span>`;
  }).join("");

  return `<div class="q-inline-visual q-inline-pie"><svg viewBox="0 0 128 128" width="116" height="116" aria-label="Pie Chart">${slices}</svg><div class="q-chart-legend">${legend}</div></div>`;
}

function renderBarSvg(spec) {
  const entries = spec.split(",").map((part) => {
    const idx = part.lastIndexOf("=");
    if (idx === -1) return null;
    const label = part.slice(0, idx).trim();
    const val = parseFloat(part.slice(idx + 1).trim());
    if (!label || !Number.isFinite(val)) return null;
    return { label, val: Math.max(0, val) };
  }).filter(Boolean).slice(0, 8);
  if (!entries.length) return "";

  const maxVal = Math.max(...entries.map((e) => e.val), 1);
  const w = Math.max(210, entries.length * 46 + 34);
  const h = 128;
  const baseY = 102;
  const chartH = 76;
  const barW = Math.min(28, Math.floor((w - 42) / entries.length) - 8);
  const step = (w - 34) / entries.length;

  const bars = entries.map((e, i) => {
    const bh = Math.max(3, (e.val / maxVal) * chartH);
    const x = 22 + i * step + (step - barW) / 2;
    const y = baseY - bh;
    const color = CHART_COLORS[i % CHART_COLORS.length];
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${bh.toFixed(1)}" rx="3" fill="${color}" />
      <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor">${e.val}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${baseY + 14}" text-anchor="middle" font-size="9.5" fill="currentColor">${escapeHtml(e.label.slice(0, 8))}</text>
    `;
  }).join("");

  return `<div class="q-inline-visual q-inline-bar"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-label="Bar Graph"><line x1="18" y1="16" x2="18" y2="${baseY}" stroke="currentColor" stroke-opacity="0.35" stroke-width="1.2"/><line x1="18" y1="${baseY}" x2="${w - 8}" y2="${baseY}" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.2"/>${bars}</svg></div>`;
}

function evalSafeGraphExpr(expr, x) {
  const s = expr.replace(/\s+/g, "").toLowerCase().replace(/^y=/, "");
  // Handle simple common functions deterministically without eval()
  if (s === "sin(x)" || s === "sinx") return Math.sin(x) * 3;
  if (s === "cos(x)" || s === "cosx") return Math.cos(x) * 3;
  if (s === "|x|" || s === "abs(x)") return Math.abs(x);
  if (s === "1/x") return Math.abs(x) < 0.25 ? NaN : 2 / x;
  if (s === "sqrt(x)") return x < 0 ? NaN : Math.sqrt(x) * 1.5;

  // Polynomial parser: a*x^3 + b*x^2 + c*x + d
  const normalized = s.replace(/-/g, "+-");
  const terms = normalized.split("+").filter(Boolean);
  let total = 0;
  for (const term of terms) {
    let m;
    if ((m = term.match(/^([+-]?\d*\.?\d*)\*?x\^(\d+)$/))) {
      const cStr = m[1];
      const coef = cStr === "" || cStr === "+" ? 1 : cStr === "-" ? -1 : parseFloat(cStr);
      const pow = parseInt(m[2], 10);
      if (!Number.isFinite(coef)) return NaN;
      total += coef * Math.pow(x, pow);
    } else if ((m = term.match(/^([+-]?\d*\.?\d*)\*?x$/))) {
      const cStr = m[1];
      const coef = cStr === "" || cStr === "+" ? 1 : cStr === "-" ? -1 : parseFloat(cStr);
      if (!Number.isFinite(coef)) return NaN;
      total += coef * x;
    } else if (/^[+-]?\d+(\.\d+)?$/.test(term)) {
      total += parseFloat(term);
    } else {
      return NaN;
    }
  }
  return total;
}

function renderGraphSvg(spec) {
  const raw = spec.trim();
  if (!raw) return "";
  const w = 196, h = 148, cx = w / 2, cy = h / 2, scale = 14;
  const toX = (x) => cx + x * scale;
  const toY = (y) => cy - y * scale;

  let grid = "";
  for (let i = -5; i <= 5; i++) {
    const gx = toX(i), gy = toY(i);
    if (i !== 0) {
      grid += `<line x1="${gx}" y1="10" x2="${gx}" y2="${h - 10}" stroke="currentColor" stroke-opacity="0.09" stroke-width="1"/>`;
      grid += `<line x1="12" y1="${gy}" x2="${w - 12}" y2="${gy}" stroke="currentColor" stroke-opacity="0.09" stroke-width="1"/>`;
    }
  }

  let plot = "";
  const ptMatches = [...raw.matchAll(/\(\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*\)/g)];
  if (ptMatches.length >= 2) {
    const pts = ptMatches.map((m) => ({ x: parseFloat(m[1]), y: parseFloat(m[2]) }));
    const maxCoord = Math.max(...pts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]), 4);
    const sc = 56 / maxCoord;
    const px = (v) => cx + v * sc;
    const py = (v) => cy - v * sc;
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(" ");
    plot = `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
      pts.map((p) => `<circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="3.2" fill="#ef4444"/>`).join("");
  } else {
    let seg = [];
    const paths = [];
    for (let x = -5; x <= 5.01; x += 0.2) {
      const y = evalSafeGraphExpr(raw, x);
      if (Number.isFinite(y) && Math.abs(y) <= 6) {
        seg.push(`${seg.length ? "L" : "M"} ${toX(x).toFixed(1)} ${toY(y).toFixed(1)}`);
      } else if (seg.length > 1) {
        paths.push(seg.join(" "));
        seg = [];
      } else {
        seg = [];
      }
    }
    if (seg.length > 1) paths.push(seg.join(" "));
    plot = paths.map((d) => `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round"/>`).join("");
  }

  if (!plot) return "";
  return `<div class="q-inline-visual q-inline-graph"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-label="Coordinate Graph">${grid}<line x1="10" y1="${cy}" x2="${w - 10}" y2="${cy}" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.3"/><line x1="${cx}" y1="8" x2="${cx}" y2="${h - 8}" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.3"/><text x="${w - 14}" y="${cy - 4}" font-size="9" font-weight="700" fill="currentColor">x</text><text x="${cx + 5}" y="15" font-size="9" font-weight="700" fill="currentColor">y</text>${plot}</svg><span class="q-graph-caption">${escapeHtml(raw)}</span></div>`;
}

function renderLatexInner(escaped) {
  let s = escaped;

  // \text{...}, \mathrm{...}, \mathbf{...}, \vec{...}, \bar{...}
  s = s.replace(/\\(?:text|mathrm|operatorname)\{([^{}]+)\}/g, "$1");
  s = s.replace(/\\mathbf\{([^{}]+)\}/g, "<strong>$1</strong>");
  s = s.replace(/\\vec\{([^{}]+)\}/g, '<span class="math-vec">$1</span>');
  s = s.replace(/\\bar\{([^{}]+)\}/g, '<span class="math-bar">$1</span>');

  // \frac{num}{den} (supports 2 levels of nesting)
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}/g, (_, n, d) => makeFracHtml(n, d));
  }

  // \sqrt[n]{x} and \sqrt{x}
  s = s.replace(
    /\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g,
    '<span class="math-sqrt"><sup class="math-root-idx">$1</sup><span class="math-radic">√</span><span class="math-radicand">$2</span></span>'
  );
  s = s.replace(
    /\\sqrt\{([^{}]+)\}/g,
    '<span class="math-sqrt"><span class="math-radic">√</span><span class="math-radicand">$1</span></span>'
  );

  // Known LaTeX symbol commands
  s = s.replace(/\\[a-zA-Z]+/g, (cmd) => (LATEX_SYMBOLS[cmd] !== undefined ? LATEX_SYMBOLS[cmd] : cmd));

  // Braced superscripts & subscripts: ^{...}, _{...}
  s = s.replace(/\^\{([^{}]+)\}/g, "<sup>$1</sup>");
  s = s.replace(/_\{([^{}]+)\}/g, "<sub>$1</sub>");

  // Single-token superscripts & subscripts inside math
  s = s.replace(/\^(-?[0-9a-zA-Z°+\-])/g, "<sup>$1</sup>");
  s = s.replace(/_([0-9a-zA-Z])/g, "<sub>$1</sub>");

  // Clean up leftover LaTeX spacing commands
  s = s.replace(/\\[,;:! ]/g, " ");
  return s;
}

function formatChemicalFormula(token) {
  return token.replace(/([A-Za-z\)])(\d+)/g, "$1<sub>$2</sub>");
}

function formatPlainSegment(escaped) {
  let s = escaped;

  // Support bare LaTeX commands even outside $...$
  if (s.includes("\\")) {
    for (let pass = 0; pass < 2; pass++) {
      s = s.replace(/\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}/g, (_, n, d) => makeFracHtml(n, d));
    }
    s = s.replace(
      /\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g,
      '<span class="math-sqrt"><sup class="math-root-idx">$1</sup><span class="math-radic">√</span><span class="math-radicand">$2</span></span>'
    );
    s = s.replace(
      /\\sqrt\{([^{}]+)\}/g,
      '<span class="math-sqrt"><span class="math-radic">√</span><span class="math-radicand">$1</span></span>'
    );
    s = s.replace(/\\vec\{([^{}]+)\}/g, '<span class="math-vec">$1</span>');
    s = s.replace(/\\bar\{([^{}]+)\}/g, '<span class="math-bar">$1</span>');
    s = s.replace(/\\(alpha|beta|gamma|delta|Delta|theta|Theta|lambda|mu|pi|rho|sigma|Sigma|phi|omega|Omega|times|div|pm|leq|geq|neq|approx|infty|degree|angle|triangle|perp|parallel|therefore|because|rightarrow|to|rightleftharpoons|sum|int|prod|lim|partial|nabla)\b/g, (m) => LATEX_SYMBOLS[m] || m);
  }

  // Notebook-style root with parentheses: √(x+1), ∛(27)
  s = s.replace(/∛\(([^()\n]+)\)/g, '<span class="math-sqrt"><sup class="math-root-idx">3</sup><span class="math-radic">√</span><span class="math-radicand">$1</span></span>');
  s = s.replace(/√\(([^()\n]+)\)/g, '<span class="math-sqrt"><span class="math-radic">√</span><span class="math-radicand">$1</span></span>');

  // Explicit braced superscripts/subscripts: x^{2n}, H_{2}O, 10^{-3}
  s = s.replace(/\^\{([^{}]+)\}/g, "<sup>$1</sup>");
  s = s.replace(/_\{([^{}]+)\}/g, "<sub>$1</sub>");

  // Unbraced caret superscripts: x^2, 10^-3, (a+b)^2, cm^2, m/s^2, SO4^2-
  s = s.replace(/([A-Za-z0-9\)\]])\^([+-]?\d+[+-]?|[+-]|[nijkx])/g, "$1<sup>$2</sup>");

  // Unbraced single-letter/element subscript with digits ONLY (never breaks snake_case): H_2O, x_1, a_2
  s = s.replace(/(^|[^A-Za-z0-9_])([A-Za-z]{1,2})_(\d+)/g, "$1$2<sub>$3</sub>");

  // Notebook-style fractions:
  // 1) Algebraic/parenthesized fractions like (x+1)/(x-1), (a+b)/2, 1/(x+1)
  s = s.replace(/\(([^()\/\n]{1,24})\)\s*\/\s*\(([^()\/\n]{1,24})\)/g, (_, n, d) => makeFracHtml(n.trim(), d.trim()));
  // 2) Parenthesized numeric or simple algebraic fractions like (1/3), (2/5), (-3/4), (a/b)
  s = s.replace(/\(([+-]?(?:\d{1,4}|[a-zA-Zπ]))\s*\/\s*([+-]?(?:\d{1,4}|[a-zA-Z]))\)/g, (_, n, d) => makeFracHtml(n, d));
  // 3) Standalone numeric fractions like 1/3, 3/4, 22/7 (excludes dates like 23/12/2026 and 24/7)
  s = s.replace(/(^|[\s=+\-×÷,;:(])(\d{1,3})\/(\d{1,3})(?=$|[\s=+\-×÷,;:.?!)])/g, (full, pre, n, d, offset, whole) => {
    if (n === "24" && d === "7") return full;
    // Skip if followed by another slash (date like 23/12/2026)
    const afterIdx = offset + full.length;
    if (whole[afterIdx] === "/") return full;
    return pre + makeFracHtml(n, d);
  });

  // Standalone reaction arrows surrounded by spaces (won't touch C++ ptr->val or HTML <!-- -->)
  s = s.replace(/ &lt;=&gt; /g, " ⇌ ");
  s = s.replace(/ &lt;-&gt; /g, " ⇌ ");
  s = s.replace(/ -&gt; /g, " → ");

  // Known chemical formulas (whole-token match so IT terms like HTML5, CSS3, MP4, IPv4, H1, F12 are NEVER touched)
  s = s.replace(/(^|[\s(,;:=+\-→⇌])([A-Z][A-Za-z0-9\(\)]*\d[A-Za-z0-9\(\)]*)(?=$|[\s),;:.?!+\-→⇌<])/g, (full, pre, tok) => {
    if (KNOWN_CHEM_FORMULAS.has(tok)) {
      return pre + formatChemicalFormula(tok);
    }
    return full;
  });

  return s;
}

/**
 * Convert plain text with math/science/chemical notation & optional [pie:...]/[bar:...]/[graph:...] into clean, XSS-safe HTML.
 */
export function formatRichText(rawText) {
  const str = String(rawText ?? "");
  if (!str) return "";

  // Extract inline visual directives [pie:...], [bar:...], [graph:...] before escaping text segments
  const visualRe = /\[(pie|bar|graph)\s*:\s*([^\]]+)\]/gi;
  const chunks = [];
  let lastV = 0;
  let vm;
  while ((vm = visualRe.exec(str)) !== null) {
    if (vm.index > lastV) {
      chunks.push({ type: "text", val: str.slice(lastV, vm.index) });
    }
    chunks.push({ type: vm[1].toLowerCase(), val: vm[2].trim() });
    lastV = visualRe.lastIndex;
  }
  if (lastV < str.length) {
    chunks.push({ type: "text", val: str.slice(lastV) });
  }

  return chunks.map((chunk) => {
    if (chunk.type === "pie") return renderPieSvg(chunk.val) || escapeHtml(`[pie: ${chunk.val}]`);
    if (chunk.type === "bar") return renderBarSvg(chunk.val) || escapeHtml(`[bar: ${chunk.val}]`);
    if (chunk.type === "graph") return renderGraphSvg(chunk.val) || escapeHtml(`[graph: ${chunk.val}]`);

    const escaped = escapeHtml(chunk.val);
    const parts = [];
    const mathRe = /\$([^$\n]+?)\$|\\\((.+?)\\\)/g;
    let lastIdx = 0;
    let m;
    while ((m = mathRe.exec(escaped)) !== null) {
      if (m.index > lastIdx) {
        parts.push(formatPlainSegment(escaped.slice(lastIdx, m.index)));
      }
      const inner = m[1] !== undefined ? m[1] : m[2];
      parts.push(`<span class="math-inline">${renderLatexInner(inner)}</span>`);
      lastIdx = mathRe.lastIndex;
    }
    if (lastIdx < escaped.length) {
      parts.push(formatPlainSegment(escaped.slice(lastIdx)));
    }
    return parts.join("");
  }).join("");
}

/**
 * Curated 1-click symbol & visual groups for the Question Editor Symbol Picker.
 */
export const SYMBOL_GROUPS = [
  {
    id: "math",
    label: "Math",
    items: [
      { label: "a/b", insert: "(1/3)", title: "Notebook Fraction (auto-stacks cleanly!)" },
      { label: "√(x)", insert: "√()", title: "Square Root with Bar", cursorOffset: -1 },
      { label: "∛(x)", insert: "∛()", title: "Cube Root with Bar", cursorOffset: -1 },
      { label: "x²", insert: "²", title: "Squared" },
      { label: "x³", insert: "³", title: "Cubed" },
      { label: "x^n", insert: "^{}", title: "Superscript / Power", cursorOffset: -1 },
      { label: "x_n", insert: "_{}", title: "Subscript", cursorOffset: -1 },
      { label: "×", insert: "×", title: "Multiply" },
      { label: "÷", insert: "÷", title: "Divide" },
      { label: "±", insert: "±", title: "Plus-Minus" },
      { label: "π", insert: "π", title: "Pi" },
      { label: "°", insert: "°", title: "Degree" },
      { label: "≤", insert: "≤", title: "Less or Equal" },
      { label: "≥", insert: "≥", title: "Greater or Equal" },
      { label: "≠", insert: "≠", title: "Not Equal" },
      { label: "≈", insert: "≈", title: "Approximately" },
      { label: "∞", insert: "∞", title: "Infinity" },
      { label: "∠", insert: "∠", title: "Angle" },
      { label: "△", insert: "△", title: "Triangle" },
      { label: "⊥", insert: "⊥", title: "Perpendicular" },
      { label: "∥", insert: "∥", title: "Parallel" },
      { label: "∴", insert: "∴", title: "Therefore" },
      { label: "∵", insert: "∵", title: "Because" },
    ],
  },
  {
    id: "science",
    label: "Science & Chem",
    items: [
      { label: "→", insert: " → ", title: "Reaction Arrow" },
      { label: "⇌", insert: " ⇌ ", title: "Reversible Reaction" },
      { label: "↑", insert: "↑", title: "Gas Evolved" },
      { label: "↓", insert: "↓", title: "Precipitate" },
      { label: "°C", insert: "°C", title: "Degree Celsius" },
      { label: "°F", insert: "°F", title: "Degree Fahrenheit" },
      { label: "Ω", insert: "Ω", title: "Ohm" },
      { label: "μ", insert: "μ", title: "Micro / Mu" },
      { label: "λ", insert: "λ", title: "Wavelength / Lambda" },
      { label: "Δ", insert: "Δ", title: "Delta / Heat" },
      { label: "α", insert: "α", title: "Alpha" },
      { label: "β", insert: "β", title: "Beta" },
      { label: "γ", insert: "γ", title: "Gamma" },
      { label: "θ", insert: "θ", title: "Theta" },
      { label: "ρ", insert: "ρ", title: "Rho / Density" },
      { label: "₀", insert: "₀", title: "Subscript 0" },
      { label: "₁", insert: "₁", title: "Subscript 1" },
      { label: "₂", insert: "₂", title: "Subscript 2" },
      { label: "₃", insert: "₃", title: "Subscript 3" },
      { label: "₄", insert: "₄", title: "Subscript 4" },
      { label: "⁺", insert: "⁺", title: "Positive Ion" },
      { label: "⁻", insert: "⁻", title: "Negative Ion" },
      { label: "H₂O", insert: "H₂O", title: "Water" },
      { label: "CO₂", insert: "CO₂", title: "Carbon Dioxide" },
      { label: "H₂SO₄", insert: "H₂SO₄", title: "Sulfuric Acid" },
    ],
  },
  {
    id: "visuals",
    label: "Graphs & Equations",
    items: [
      { label: "Pie Chart", insert: " [pie: Science=40, Maths=30, GK=20, Hindi=10]", title: "Insert Interactive Pie Chart" },
      { label: "Bar Graph", insert: " [bar: A=15, B=30, C=20, D=35]", title: "Insert Bar Graph" },
      { label: "Curve Graph", insert: " [graph: y=x^2]", title: "Insert Coordinate Graph (e.g. y=x^2, y=2x+1, y=sin(x))" },
      { label: "Point Graph", insert: " [graph: (0,0),(1,2),(2,4),(3,6)]", title: "Plot Coordinate Points" },
      { label: "∑ Sum", insert: "$\\sum_{i=1}^{n} i$", title: "Summation" },
      { label: "∫ Integral", insert: "$\\int_{a}^{b} f(x)\\,dx$", title: "Integral" },
      { label: "lim", insert: "$\\lim_{x \\to 0}$", title: "Limit" },
      { label: "v⃗ Vector", insert: "$\\vec{F}$", title: "Vector Arrow" },
      { label: "x̄ Mean", insert: "$\\bar{x}$", title: "Overbar / Mean" },
      { label: "Frac {}", insert: "\\frac{}{}", title: "Complex LaTeX Fraction", cursorOffset: -3 },
    ],
  },
  {
    id: "general",
    label: "GK & Units",
    items: [
      { label: "₹", insert: "₹", title: "Indian Rupee" },
      { label: "‰", insert: "‰", title: "Per Mille" },
      { label: "∈", insert: "∈", title: "Element Of" },
      { label: "∪", insert: "∪", title: "Union" },
      { label: "∩", insert: "∩", title: "Intersection" },
      { label: "—", insert: "—", title: "Em Dash" },
      { label: "•", insert: "•", title: "Bullet" },
    ],
  },
];
