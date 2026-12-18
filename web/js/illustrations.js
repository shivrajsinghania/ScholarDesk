import { escapeHtml } from "./utils.js";

export const HERO_WORKSTATION_SVG = `
<div class="hero-laptop-wrap" aria-label="Digital Tech Computer Training Centre">
  <div class="hero-laptop-logo-float brand-logo-slot">
    <img src="/assets/digital-tech-logo.jpg" alt="DIGITAL TECH" />
  </div>
  <div class="hero-laptop-lid">
    <div class="hero-laptop-cam" aria-hidden="true"></div>
    <div class="hero-ad-card">
      <div class="hero-ad-topbar">
        <span class="hero-ad-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="hero-ad-title">DIGITAL TECH &bull; LIVE LAB</span>
        <span class="hero-ad-live-pill">LIVE</span>
      </div>
      <div class="hero-ad-screen">
        <div class="hero-ad-slide ad-s1">
          <span class="ad-badge">ADMISSIONS OPEN</span>
          <strong>ADCA &bull; DCA &bull; Tally Prime</strong>
          <small>Python &bull; Typing &bull; Practical Lab</small>
          <div class="ad-tags"><span>ISO 9001:2015</span><span>Job-Ready</span></div>
        </div>
        <div class="hero-ad-slide ad-s2">
          <span class="ad-badge green">SMART MCQ PORTAL</span>
          <strong>Live LAN Examinations</strong>
          <small>Instant Results &amp; Auto Grading</small>
          <div class="ad-tags"><span>AI Studio</span><span>Live Score</span></div>
        </div>
        <div class="hero-ad-slide ad-s3">
          <span class="ad-badge gold">OFFICIAL CREDENTIALS</span>
          <strong>Certificates &amp; PVC IDs</strong>
          <small>Simli, Patna City &bull; Skill Assessment</small>
          <div class="ad-tags"><span>CR80 PVC</span><span>Print &amp; PNG</span></div>
        </div>
      </div>
    </div>
  </div>
  <div class="hero-laptop-base" aria-hidden="true">
    <div class="hero-laptop-notch"></div>
  </div>
</div>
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
