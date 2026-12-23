import { escapeHtml } from "./utils.js";

export const HERO_WORKSTATION_SVG = `
<div class="dash-ad-billboard" role="region" aria-label="Digital Tech Commercial Showcase">
  <div class="dash-ad-chrome">
    <div class="dash-ad-chrome-left">
      <span class="dash-ad-live-badge"><i aria-hidden="true"></i>FEATURED AD</span>
      <span class="dash-ad-brand-mini"><span class="dt-brand-font">DIGITAL TECH</span> &bull; PATNA CITY</span>
    </div>
    <div class="dash-ad-chrome-right">
      <span class="dash-ad-iso-chip">ISO 9001:2015 CERTIFIED</span>
      <span class="dash-ad-helpline-chip">&#9742; +91 9504977955</span>
    </div>
  </div>

  <div class="dash-ad-viewport">
    <!-- Slide 1: Futuristic Tech Editorial (Real Studio Visual) -->
    <div class="dash-ad-slide das-1 das-photo-slide">
      <img class="das-bg-photo" src="/assets/ads/ad-dash-tech.jpg" alt="" aria-hidden="true" decoding="async" />
      <div class="das-scrim das-scrim-navy" aria-hidden="true"></div>
      <div class="das-overlay-content">
        <span class="das-kicker gold">ADMISSIONS OPEN &bull; 2027 BATCH</span>
        <h3 class="das-headline">Build Your <span>Tech Career</span> with Practical Mastery</h3>
        <p class="das-sub">100% Hands-on Computer Lab at <span class="dt-brand-font">DIGITAL TECH</span> &bull; Guided by Director Suraj Kumar Jaiswal.</p>
        <div class="das-course-row">
          <span class="das-course-chip"><strong>ADCA</strong> 12 Months</span>
          <span class="das-course-chip"><strong>Tally Prime</strong> + GST</span>
          <span class="das-course-chip"><strong>Python</strong> &amp; Coding</span>
          <span class="das-course-chip"><strong>DCA</strong> &amp; Typing</span>
        </div>
      </div>
    </div>

    <!-- Slide 2: Bold Hardware & Gaming Showroom Poster -->
    <div class="dash-ad-slide das-2">
      <div class="das-showroom-stripe" aria-hidden="true"></div>
      <div class="das-content-grid">
        <div class="das-copy">
          <span class="das-kicker cyan">HARDWARE &amp; GAMING HUB</span>
          <h3 class="das-headline">Custom <span>Gaming PCs</span>, Laptops &amp; Pro Repairs</h3>
          <p class="das-sub">Complete IT Solutions under one roof &mdash; Desktop Sales, Custom Gaming Rigs, Printers, Original Spares &amp; Fast Servicing.</p>
          <div class="das-spec-row">
            <span>Desktop &amp; Laptop</span>
            <span>Gaming Assembly</span>
            <span>Printer &amp; Spares</span>
            <span>Best City Price</span>
          </div>
        </div>
        <div class="das-visual-hardware">
          <div class="das-hw-glow" aria-hidden="true"></div>
          <img src="/assets/banner/hardware-cluster.png" alt="Desktop, Gaming PC, Laptop, Monitor, Printer and Components" decoding="async" />
        </div>
      </div>
    </div>

    <!-- Slide 3: Luxury Gold & Emerald Certification Editorial (Real Studio Visual) -->
    <div class="dash-ad-slide das-3 das-photo-slide">
      <img class="das-bg-photo" src="/assets/ads/ad-dash-cert.jpg" alt="" aria-hidden="true" decoding="async" />
      <div class="das-scrim das-scrim-emerald" aria-hidden="true"></div>
      <div class="das-overlay-content">
        <span class="das-kicker emerald">ISO 9001:2015 CERTIFIED ASSESSMENT</span>
        <h3 class="das-headline">Smart <span>MCQ Exams</span> &amp; Verified Credentials</h3>
        <p class="das-sub">Automated LAN &amp; Online Testing, AI Question Generator, Instant Merit Reports &amp; Official CR80 PVC Student ID Cards.</p>
        <div class="das-spec-row">
          <span>AI Question Generator</span>
          <span>Instant Auto-Grading</span>
          <span>CR80 PVC IDs</span>
          <span>Print-Ready Certs</span>
        </div>
      </div>
    </div>

    <!-- Slide 4: Official Multi-Brand Partner & Trust Strip -->
    <div class="dash-ad-slide das-4">
      <div class="das-printed-waves" aria-hidden="true"></div>
      <div class="das-content-grid das-trust-layout">
        <div class="das-copy">
          <span class="das-kicker gold">AUTHORIZED IT &amp; TRAINING PARTNER</span>
          <h3 class="das-headline"><span class="dt-brand-font">DIGITAL TECH</span> <span>Computer Training Centre</span></h3>
          <p class="das-sub">Simli, Opposite SBI Bank, Maharani Mandir Lane, Patna City, Patna-8<br /><strong>Director: Suraj Kumar Jaiswal</strong></p>
          <div class="das-brands-ribbon">
            <img src="/assets/banner/brands/dell.png" alt="Dell" decoding="async" />
            <img src="/assets/banner/brands/hp.png" alt="HP" decoding="async" />
            <img src="/assets/banner/brands/ryzen.png" alt="AMD Ryzen" decoding="async" />
            <img src="/assets/banner/brands/nvidia.png" alt="NVIDIA" decoding="async" />
            <img src="/assets/banner/brands/logitech.png" alt="Logitech" decoding="async" />
            <img src="/assets/banner/brands/zebronics.png" alt="Zebronics" decoding="async" />
            <img src="/assets/banner/brands/frontech.png" alt="Frontech" decoding="async" />
            <img src="/assets/banner/brands/prodot.png" alt="ProDot" decoding="async" />
            <img src="/assets/banner/brands/consistent.png" alt="Consistent" decoding="async" />
          </div>
        </div>
        <div class="das-iso-seal-wrap">
          <img src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015 Certified" decoding="async" />
        </div>
      </div>
    </div>
  </div>

  <div class="dash-ad-progress" aria-hidden="true">
    <span class="dap-seg s1"><i></i></span>
    <span class="dap-seg s2"><i></i></span>
    <span class="dap-seg s3"><i></i></span>
    <span class="dap-seg s4"><i></i></span>
  </div>
</div>
`;

export const LOGIN_PORTAL_SVG = `
<div class="lp-ad-stage" role="region" aria-label="Digital Tech Printed Advertisement">
  <div class="lp-ad-badge-bar">
    <span class="lp-ad-tag">OFFICIAL AD</span>
    <span class="lp-ad-director">Director: Suraj Kumar Jaiswal</span>
  </div>

  <div class="lp-ad-slides">
    <!-- Scene 1: Real Photographic Lab Brochure Ad -->
    <div class="lp-ad-slide lp-s1 lp-photo-slide">
      <img class="lp-bg-photo" src="/assets/ads/ad-landing-lab.jpg" alt="Digital Tech Computer Lab" decoding="async" />
      <div class="lp-photo-scrim" aria-hidden="true"></div>
      <div class="lp-s1-photo-copy">
        <span class="lp-ribbon-gold">ADMISSIONS OPEN &bull; 2027 BATCH</span>
        <strong class="lp-s1-title">Job-Ready Computer Courses &amp; Practical Lab</strong>
        <div class="lp-mini-tags">
          <span>ADCA</span><span>DCA</span><span>Tally Prime</span><span>Python</span><span>Typing</span>
        </div>
        <small class="lp-s1-sub">100% Practical Classes &bull; Instant MCQ Results &bull; ISO Verified Certificate</small>
      </div>
    </div>

    <!-- Scene 2: Printed Hardware & Gaming Showroom Poster -->
    <div class="lp-ad-slide lp-s2">
      <div class="lp-s2-hero">
        <div class="lp-s2-copy">
          <span class="lp-ribbon-gold">DEALS IN: DESKTOP, LAPTOP &amp; PRINTER</span>
          <strong class="lp-s2-title">Sales, Spare, Repair &amp; Custom Gaming Systems</strong>
          <small class="lp-s2-foot">Genuine IT Hardware &bull; Fast Lab Servicing &bull; Best Patna City Rates</small>
        </div>
        <div class="lp-s2-art">
          <img src="/assets/banner/hardware-cluster.png" alt="Desktop, Laptop, Monitor, Printer and Gaming PC" decoding="async" />
        </div>
      </div>
    </div>

    <!-- Scene 3: Clean Bright Multi-Brand Authorized Dealer Showcase -->
    <div class="lp-ad-slide lp-s3">
      <div class="lp-s3-wrap">
        <div class="lp-s3-head">
          <div>
            <span class="lp-ribbon-navy">AUTHORIZED HARDWARE &amp; TRAINING HUB</span>
            <strong class="lp-s3-title">100% Genuine Brands &amp; Custom PC Assembly</strong>
          </div>
          <img class="lp-s3-iso" src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015" decoding="async" />
        </div>
        <div class="lp-brand-grid">
          <img src="/assets/banner/brands/dell.png" alt="Dell" decoding="async" />
          <img src="/assets/banner/brands/hp.png" alt="HP" decoding="async" />
          <img src="/assets/banner/brands/ryzen.png" alt="AMD Ryzen" decoding="async" />
          <img src="/assets/banner/brands/nvidia.png" alt="NVIDIA" decoding="async" />
          <img src="/assets/banner/brands/logitech.png" alt="Logitech" decoding="async" />
          <img src="/assets/banner/brands/zebronics.png" alt="Zebronics" decoding="async" />
          <img src="/assets/banner/brands/frontech.png" alt="Frontech" decoding="async" />
          <img src="/assets/banner/brands/prodot.png" alt="ProDot" decoding="async" />
          <img src="/assets/banner/brands/consistent.png" alt="Consistent" decoding="async" />
        </div>
      </div>
    </div>
  </div>

  <div class="lp-ad-progress" aria-hidden="true">
    <span class="lp-prog p1"><i></i></span>
    <span class="lp-prog p2"><i></i></span>
    <span class="lp-prog p3"><i></i></span>
  </div>
</div>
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

export const SUBJECT_STREAMS = [
  { id: "all", label: "All Streams" },
  { id: "computer", label: "Computer / IT" },
  { id: "academic", label: "Academic / Matric" },
  { id: "gk", label: "GK & Current Affairs" },
];

const GK_MATCH = /(^|\b)(gk|g\.k\.?|general\s*knowledge|current\s*affairs?|samanya\s*gyan|static\s*gk|awareness|quiz)(\b|$)/i;
const ACADEMIC_MATCH = /(matric|class\s*\d+|board|10th|12th|science|physics|chem|bio|math|algebra|geometry|trig|stat|calc|social|history|geo|geography|civics|polity|econom|hindi|english|sanskrit|grammar|ncert|bseb|cbse|academic|aptitude|reason)/i;
const COMPUTER_MATCH = /(python|java|c\+\+|coding|program|software|algo|sql|dbms|data|tally|excel|office|word|powerpoint|account|gst|typing|mscit|ccc|dca|adca|html|css|web|internet|network|cyber|cloud|react|js|javascript|computer|hardware|os|operating)/i;

export function inferSubjectCategory(subjectName = "", explicitCategory = "") {
  const clean = String(explicitCategory || "").trim().toLowerCase();
  if (clean === "computer" || clean === "academic" || clean === "gk") return clean;
  if (GK_MATCH.test(subjectName)) return "gk";
  if (ACADEMIC_MATCH.test(subjectName)) return "academic";
  if (COMPUTER_MATCH.test(subjectName)) return "computer";
  return "computer";
}

const GK_THEME = {
  cls: "subj-theme-gk",
  tag: "General Knowledge",
  svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><circle cx="32" cy="22" r="15" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="2"/><path d="M32 12l4 10-4 10-4-10 4-10z" fill="rgba(255,255,255,0.35)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="32" cy="22" r="2.2" fill="#fff"/></svg>`,
};

const MATRIC_THEME = {
  cls: "subj-theme-academic",
  tag: "Academic / Matric",
  svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><path d="M12 18l20-9 20 9-20 9-20-9z" fill="rgba(255,255,255,0.2)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M20 22v9c0 3 5.5 5 12 5s12-2 12-5v-9" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M52 18v11" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
};

const SUBJECT_THEMES = [
  {
    match: GK_MATCH,
    cls: GK_THEME.cls,
    tag: GK_THEME.tag,
    svg: GK_THEME.svg,
  },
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
    match: /(math|aptitude|reason|stat|calc|algebra|geometry|trig)/i,
    cls: "subj-theme-math",
    tag: "Quantitative & Math",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><rect x="10" y="5" width="44" height="34" rx="8" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/><path d="M22 15v10M17 20h10M37 20h10M20 31l8-6M38 29h8M38 33h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  },
  {
    match: /(science|physics|chem|bio|social|history|geo|civics|econom|english|hindi|sanskrit)/i,
    cls: "subj-theme-science",
    tag: "Academic / Matric",
    svg: `<svg viewBox="0 0 64 44" fill="none" aria-hidden="true"><path d="M16 11h14a4 4 0 014 4v21a3 3 0 00-3-3H16V11zM48 11H34a4 4 0 00-4 4v21a3 3 0 013-3h15V11z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
  },
  {
    match: /(matric|class\s*\d+|board|10th|12th|ncert|bseb|cbse|academic)/i,
    cls: MATRIC_THEME.cls,
    tag: MATRIC_THEME.tag,
    svg: MATRIC_THEME.svg,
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

export function getSubjectVisual(subjectName = "", idx = 0, explicitCategory = "") {
  const cat = String(explicitCategory || "").trim().toLowerCase();
  if (cat === "gk") return GK_THEME;
  const matched = SUBJECT_THEMES.find((t) => t.match.test(subjectName));
  if (matched) return matched;
  if (cat === "academic") return MATRIC_THEME;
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
