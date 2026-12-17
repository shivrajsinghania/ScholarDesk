import { escapeHtml } from "./utils.js";

export const HERO_WORKSTATION_SVG = `
<svg class="hero-edu-svg" viewBox="0 0 420 260" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="hw-screen" x1="65" y1="36" x2="295" y2="195" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#eef4ff"/>
    </linearGradient>
    <linearGradient id="hw-blue" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#1d4ed8"/>
    </linearGradient>
    <linearGradient id="hw-navy" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#101b3e"/>
      <stop offset="100%" stop-color="#1e3a8a"/>
    </linearGradient>
  </defs>

  <!-- Soft sky-wave aura -->
  <ellipse cx="215" cy="140" rx="175" ry="102" fill="rgba(255,255,255,0.12)"/>
  <circle cx="352" cy="54" r="36" fill="rgba(96,165,250,0.18)"/>
  <circle cx="52" cy="195" r="28" fill="rgba(245,158,11,0.18)"/>

  <!-- Laptop Frame -->
  <rect x="64" y="34" width="238" height="162" rx="14" fill="#0d1530" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
  <rect x="74" y="44" width="218" height="142" rx="8" fill="url(#hw-screen)"/>
  <!-- Laptop Base -->
  <path d="M44 198h278c4 0 7 4 5 8-3 5-9 8-16 8H55c-7 0-13-3-16-8-2-4 1-8 5-8z" fill="#cbd5e1"/>
  <rect x="155" y="198" width="56" height="5" rx="2.5" fill="#94a3b8"/>

  <!-- Screen Topbar inside laptop -->
  <rect x="74" y="44" width="218" height="24" rx="8" fill="#e2ebfc"/>
  <rect x="74" y="60" width="218" height="8" fill="#e2ebfc"/>
  <circle cx="88" cy="56" r="4" fill="#ef4444"/>
  <circle cx="100" cy="56" r="4" fill="#f59e0b"/>
  <circle cx="112" cy="56" r="4" fill="#10b981"/>
  <rect x="218" y="51" width="62" height="10" rx="5" fill="#1d63ed"/>

  <!-- Question Card inside screen -->
  <rect x="88" y="78" width="124" height="12" rx="4" fill="#1e293b" opacity="0.82"/>
  <rect x="88" y="95" width="96" height="7" rx="3.5" fill="#64748b" opacity="0.5"/>

  <!-- Option rows inside screen -->
  <rect x="88" y="112" width="126" height="18" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
  <circle cx="99" cy="121" r="5" fill="#e2e8f0"/>
  <rect x="110" y="118.5" width="76" height="5" rx="2.5" fill="#94a3b8"/>

  <rect x="88" y="135" width="126" height="18" rx="6" fill="#dbeafe" stroke="#2563eb" stroke-width="1.5"/>
  <circle cx="99" cy="144" r="5" fill="#2563eb"/>
  <path d="M96.8 144.2l1.6 1.6 3.2-3.3" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="110" y="141.5" width="86" height="5" rx="2.5" fill="#1d4ed8"/>

  <rect x="88" y="158" width="126" height="18" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
  <circle cx="99" cy="167" r="5" fill="#e2e8f0"/>
  <rect x="110" y="164.5" width="68" height="5" rx="2.5" fill="#94a3b8"/>

  <!-- Question Palette mini grid on right side of screen -->
  <rect x="224" y="78" width="56" height="98" rx="8" fill="#ffffff" stroke="#dbe5f8" stroke-width="1.2"/>
  <rect x="232" y="87" width="11" height="11" rx="3" fill="#10b981"/>
  <rect x="246" y="87" width="11" height="11" rx="3" fill="#10b981"/>
  <rect x="260" y="87" width="11" height="11" rx="3" fill="#2563eb"/>
  <rect x="232" y="102" width="11" height="11" rx="3" fill="#e2e8f0"/>
  <rect x="246" y="102" width="11" height="11" rx="3" fill="#10b981"/>
  <rect x="260" y="102" width="11" height="11" rx="3" fill="#e2e8f0"/>
  <rect x="232" y="117" width="11" height="11" rx="3" fill="#e2e8f0"/>
  <rect x="246" y="117" width="11" height="11" rx="3" fill="#e2e8f0"/>
  <rect x="260" y="117" width="11" height="11" rx="3" fill="#e2e8f0"/>
  <rect x="232" y="142" width="40" height="8" rx="4" fill="#dbeafe"/>
  <rect x="232" y="142" width="26" height="8" rx="4" fill="#10b981"/>
  <rect x="232" y="156" width="40" height="12" rx="6" fill="url(#hw-blue)"/>

  <!-- Connected Student Tablet (Multi-PC LAN sync) -->
  <rect x="312" y="106" width="76" height="104" rx="11" fill="#0f172a" stroke="rgba(255,255,255,0.35)" stroke-width="1.8"/>
  <rect x="319" y="115" width="62" height="82" rx="6" fill="#f8fafc"/>
  <circle cx="350" cy="203" r="2.5" fill="#64748b"/>
  <circle cx="350" cy="143" r="16" fill="#d1fae5"/>
  <path d="M342 143l5.5 5.5 11-11" stroke="#059669" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="330" y="167" width="40" height="6" rx="3" fill="#1e293b" opacity="0.75"/>
  <rect x="335" y="178" width="30" height="5" rx="2.5" fill="#10b981"/>

  <!-- Graduation Cap Badge Top-Left -->
  <g transform="translate(22, 24)">
    <rect width="54" height="54" rx="16" fill="#ffffff" opacity="0.96"/>
    <path d="M27 14L11 22l16 8 16-8-16-8z" fill="#1d63ed"/>
    <path d="M17 26v8c0 3.2 4.5 6 10 6s10-2.8 10-6v-8l-10 5-10-5z" fill="#1e3a8a"/>
    <path d="M40 23.5V34" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="40" cy="35" r="2.2" fill="#f59e0b"/>
  </g>

  <!-- LAN Signal Link Arc -->
  <path d="M304 114c12-10 22-10 30-4" stroke="#93c5fd" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>
</svg>
`;

export const LOGIN_PORTAL_SVG = `
<svg class="login-edu-svg" viewBox="0 0 380 215" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <ellipse cx="190" cy="115" rx="160" ry="86" fill="rgba(255,255,255,0.08)"/>
  <circle cx="60" cy="58" r="26" fill="rgba(59,130,246,0.22)"/>
  <circle cx="322" cy="162" r="24" fill="rgba(16,185,129,0.20)"/>

  <!-- Central Desk / Tablet Exam Interface -->
  <rect x="78" y="30" width="224" height="145" rx="16" fill="#ffffff" stroke="rgba(147,197,253,0.45)" stroke-width="2"/>
  <rect x="92" y="45" width="90" height="10" rx="5" fill="#0f172a" opacity="0.8"/>
  <rect x="92" y="61" width="136" height="6" rx="3" fill="#94a3b8" opacity="0.6"/>

  <!-- Interactive MCQ Pill Rows -->
  <rect x="92" y="79" width="196" height="22" rx="8" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.4"/>
  <circle cx="107" cy="90" r="6" fill="#2563eb"/>
  <path d="M104.5 90.2l1.8 1.8 3.6-3.7" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="121" y="87" width="102" height="6" rx="3" fill="#1d4ed8"/>

  <rect x="92" y="108" width="196" height="22" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/>
  <circle cx="107" cy="119" r="6" fill="#e2e8f0"/>
  <rect x="121" y="116" width="84" height="6" rx="3" fill="#94a3b8"/>

  <rect x="92" y="137" width="196" height="22" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/>
  <circle cx="107" cy="148" r="6" fill="#e2e8f0"/>
  <rect x="121" y="145" width="118" height="6" rx="3" fill="#94a3b8"/>

  <!-- Floating Timer Pill -->
  <rect x="22" y="104" width="86" height="34" rx="17" fill="#ffffff"/>
  <circle cx="40" cy="121" r="9" fill="#fef3c7"/>
  <path d="M40 116v5l3.2 2" stroke="#d97706" stroke-width="1.8" stroke-linecap="round"/>
  <rect x="55" y="118" width="40" height="6" rx="3" fill="#0f172a" opacity="0.78"/>

  <!-- Floating Certificate Medal -->
  <rect x="274" y="42" width="84" height="44" rx="12" fill="#ffffff"/>
  <circle cx="295" cy="64" r="11" fill="#d1fae5"/>
  <path d="M291 64l3 3 5.5-5.5" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="312" y="57" width="34" height="6" rx="3" fill="#0f172a" opacity="0.8"/>
  <rect x="312" y="67" width="24" height="5" rx="2.5" fill="#10b981"/>
</svg>
`;

export function emptyStateSvg(kind = "default") {
  const icons = {
    results: `<circle cx="32" cy="32" r="26" fill="var(--accent-soft)"/><path d="M20 42V30M28 42V24M36 42V34M44 42V20" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>`,
    students: `<circle cx="32" cy="32" r="26" fill="var(--accent-soft)"/><circle cx="32" cy="25" r="6" stroke="var(--accent)" stroke-width="2.4"/><path d="M20 43c2.5-5.5 7-8 12-8s9.5 2.5 12 8" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`,
    questions: `<circle cx="32" cy="32" r="26" fill="var(--accent-soft)"/><rect x="21" y="18" width="22" height="28" rx="4" stroke="var(--accent)" stroke-width="2.4"/><path d="M26 26h12M26 33h12M26 40h7" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"/>`,
    certificate: `<circle cx="32" cy="32" r="26" fill="var(--warning-soft)"/><circle cx="32" cy="26" r="8" stroke="var(--warning)" stroke-width="2.4"/><path d="M27 33l-2 13 7-4 7 4-2-13" stroke="var(--warning)" stroke-width="2.4" stroke-linejoin="round"/>`,
  };
  return `<svg class="empty-illustration" viewBox="0 0 64 64" fill="none" aria-hidden="true">${icons[kind] || icons.questions}</svg>`;
}

const SUBJECT_THEMES = [
  {
    match: /(python|java|c\+\+|coding|program|software|algo|sql|dbms|data)/i,
    cls: "subj-theme-code",
    tag: "Programming & Logic",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><rect x="6" y="4" width="52" height="36" rx="8" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/><path d="M22 17l-6 5 6 5M42 17l6 5-6 5M35 14l-6 16" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    match: /(tally|excel|office|word|powerpoint|account|gst|typing|mscit|ccc)/i,
    cls: "subj-theme-office",
    tag: "Office & Accounting",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><rect x="8" y="4" width="48" height="36" rx="8" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/><path d="M16 15h32M16 23h32M16 31h32M28 11v24" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
  },
  {
    match: /(html|css|web|internet|network|cyber|cloud|react|js|javascript)/i,
    cls: "subj-theme-web",
    tag: "Web & Networking",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><circle cx="32" cy="22" r="15" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="2"/><ellipse cx="32" cy="22" rx="7" ry="15" stroke="#fff" stroke-width="1.8"/><path d="M17 22h30" stroke="#fff" stroke-width="1.8"/></svg>`,
  },
  {
    match: /(math|aptitude|reason|stat|calc|algebra|geometry)/i,
    cls: "subj-theme-math",
    tag: "Quantitative & Math",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><rect x="10" y="5" width="44" height="34" rx="8" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/><path d="M22 15v10M17 20h10M37 20h10M20 31l8-6M38 29h8M38 33h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  },
  {
    match: /(science|physics|chem|bio|gk|general|english|hindi)/i,
    cls: "subj-theme-science",
    tag: "Core Academics",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><path d="M16 11h14a4 4 0 014 4v21a3 3 0 00-3-3H16V11zM48 11H34a4 4 0 00-4 4v21a3 3 0 013-3h15V11z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
  },
];

const FALLBACK_THEMES = [
  {
    cls: "subj-theme-cobalt",
    tag: "Computer & IT",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><rect x="12" y="6" width="40" height="26" rx="5" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="2"/><path d="M24 38h16M32 32v6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M21 19l5 5 11-11" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    cls: "subj-theme-teal",
    tag: "Assessment Module",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><circle cx="32" cy="22" r="15" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="2"/><path d="M25 22l5 5 10-10" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
];

export function getSubjectVisual(subjectName = "", idx = 0) {
  const matched = SUBJECT_THEMES.find((t) => t.match.test(subjectName));
  if (matched) return matched;
  return FALLBACK_THEMES[idx % FALLBACK_THEMES.length];
}

export function renderPassDonutSvg(passRate = 0, passCount = 0, failCount = 0) {
  const total = passCount + failCount;
  const pct = total ? Math.max(0, Math.min(100, Number(passRate) || 0)) : 0;
  const r = 52;
  const circ = 2 * Math.PI * r;
  const passArc = (pct / 100) * circ;
  const failArc = total ? circ - passArc : 0;

  return `
    <div class="donut-chart-wrap">
      <svg class="donut-svg" viewBox="0 0 132 132" aria-label="Pass rate ${escapeHtml(String(pct))}%">
        <circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--border)" stroke-width="14"/>
        ${total && failArc > 0 ? `<circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--danger)" stroke-width="14" stroke-dasharray="${circ}" stroke-dashoffset="0" opacity="0.28" transform="rotate(-90 66 66)"/>` : ""}
        ${total ? `<circle class="donut-pass-arc" cx="66" cy="66" r="${r}" fill="none" stroke="var(--success)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${passArc} ${circ}" transform="rotate(-90 66 66)"/>` : ""}
        <text x="66" y="63" text-anchor="middle" class="donut-pct">${total ? `${pct}%` : "—"}</text>
        <text x="66" y="81" text-anchor="middle" class="donut-sub">${total ? "Pass Rate" : "No Data"}</text>
      </svg>
    </div>
  `;
}
